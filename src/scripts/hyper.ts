import { Hyperspace } from './hyperspace';
import { handoff } from './jump';

export const { hs, prismPhase } = (() => {
	const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const figure = document.querySelector<HTMLElement>('.avatar')!;
	// arriving mid-jump from another page: start in the tunnel with the same colour

	const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
	const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
	const mix = (a: number[], b: number[], t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
	const toHex = (c: number[]) =>
		'#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');

	// the rocket stays slid out while in hyperspace (hoisted: the Hyperspace callback below uses it)
	function syncRocket(inHyperspace: boolean) {
		document.querySelector('.rocket')?.toggleAttribute('data-hyperspace', inHyperspace);
	}

	// ---- hyperspace -------------------------------------------------------

	const hs = new Hyperspace(document.getElementById('space') as HTMLCanvasElement, {
		autoStart: false, // calm open space until the button is pressed
		startInTunnel: !!handoff,
		...(reduced && { shake: 0, flashIntensity: 0.3 }),
		onStateChange(state) {
			figure.dataset.state = state;
			const inHyperspace = state === 'entering' || state === 'tunnel';
			syncRocket(inHyperspace);
		},
	});
	if (handoff) hs.flash = 0.6; // pick up the whiteout the old page left off at

	// rocket button, bottom left, on every page: the same toggle as Shift+H, reachable by touch
	const rocket = document.createElement('button');
	rocket.type = 'button';
	rocket.className = 'rocket';
	rocket.innerHTML = '<span aria-hidden="true">🚀</span>';
	rocket.title = 'Shift+H';
	rocket.setAttribute('aria-label', 'Toggle hyperspace');
	rocket.setAttribute('aria-keyshortcuts', 'Shift+H');
	rocket.addEventListener('click', () => hs.toggle());
	document.body.append(rocket);
	syncRocket(hs.inHyperspace);

	// Shift+H toggles hyperspace on every page (Space is taken by links and buttons on the nav pages)
	addEventListener('keydown', (e) => {
		if (e.code !== 'KeyH' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
		if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
		e.preventDefault();
		hs.toggle();
	});

	// ---- Prism color cycle ------------------------------------------------

	// Red, green, blue, purple — the Prism saber colors
	const PRISM = [
		[225, 29, 72],
		[16, 185, 129],
		[37, 99, 235],
		[147, 51, 234],
	];
	const SILVER = [148, 163, 184];
	const WHITE = [255, 255, 255];
	const SECONDS_PER_COLOR = 5;
	const COLOR_INTERVAL = 1000 / 15;

	let phase = handoff?.phase ?? 2; // start on blue, which matches hyperspace's default look
	const prismPhase = () => phase; // so nav.ts can hand the colour to the next page

	function prismColor(p: number) {
		const i = Math.floor(p) % PRISM.length;
		const f = p - Math.floor(p);
		const s = f * f * (3 - 2 * f);
		return mix(PRISM[i], PRISM[(i + 1) % PRISM.length], s);
	}

	function applyColors(c: number[]) {
		hs.set('tunnelDeep', toHex(c));
		hs.set('tunnelMid', toHex(mix(c, WHITE, 0.5)));
		hs.set('tunnelLight', toHex(mix(c, WHITE, 0.65)));
		hs.set('starColor', toHex(mix(c, WHITE, 0.25)));
		hs.set('flashColor', toHex(mix(c, WHITE, 0.75)));
	}

	applyColors(prismColor(phase));

	// ---- per-frame: warp coupling and color cycle -------------------------

	const shakeAmp = hs.opts.shake;
	let last = performance.now();
	let lastColorPush = 0;

	function frame(now: number) {
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;

		const warp = hs.e || 0; // 0 = open space, 1 = lightspeed (eased)

		// the colors only move while the jump is on
		if (hs.warp > 0) {
			phase = (phase + dt / SECONDS_PER_COLOR) % PRISM.length;
			if (now - lastColorPush >= COLOR_INTERVAL) {
				lastColorPush = now;
				applyColors(prismColor(phase));
			}
		}
		const tint = mix(SILVER, mix(prismColor(phase), WHITE, 0.2), clamp(warp * 2, 0, 1));

		const shake = warp * shakeAmp * 5;
		const style = figure.style;
		style.setProperty('--warp', warp.toFixed(4));
		style.setProperty('--tunnel', (hs.tunnel || 0).toFixed(4));
		style.setProperty('--flash', clamp(hs.flash || 0, 0, 1).toFixed(4));
		style.setProperty('--tint', tint.map(Math.round).join(', '));
		const shx = `${((Math.random() - 0.5) * shake).toFixed(2)}px`;
		const shy = `${((Math.random() - 0.5) * shake).toFixed(2)}px`;
		style.setProperty('--shx', shx);
		style.setProperty('--shy', shy);
		rocket.style.setProperty('--shx', shx); // the rocket jiggles along with the avatar
		rocket.style.setProperty('--shy', shy);

		requestAnimationFrame(frame);
	}

	requestAnimationFrame(frame);
	return { hs, prismPhase };
})();
