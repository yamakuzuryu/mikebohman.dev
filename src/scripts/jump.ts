/*
 * jump.ts — timing for "hyperspace between pages".
 *
 *   departure(hs, {fadeHeader})
 *                      jump to lightspeed; resolves once we're in the tunnel (false if skipped)
 *   arrival(hs, ready) once `ready` settles, drop out of hyperspace and bring the page chrome back
 *   handoff            {phase} left by the previous page, or null
 *
 * The arriving half starts in the inline <head> script in BaseLayout.astro: `pagereveal` fires
 * before module scripts run, so that script reads the handoff and leaves it on window.hsBoot.
 */
import type { Hyperspace } from './hyperspace';

export const { handoff, revealed, departure, arrival, saveHandoff, showChrome } = (() => {
	const FLASH_SETTLE = 250; // ms to let the whiteout land before we navigate / swap the page
	const CHROME_DELAY = 600; // ms after exit() starts before nav and content fade back in

	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const root = document.documentElement;
	const frame = () => new Promise(requestAnimationFrame);
	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	const { key, handoff, revealed } = window.hsBoot;

	// page content (and the header, to or from home) is hidden for the whole jump (see site.css)
	const hideChrome = () => (root.dataset.chrome = 'hidden');
	const showChrome = () => {
		delete root.dataset.chrome;
		delete root.dataset.fadeHeader;
	};
	// the nav stays clickable between child pages, so a new jump can start before the last one lands
	let departures = 0;

	async function departure(hs: Hyperspace, { fadeHeader = false } = {}) {
		if (reduced.matches) return false;
		departures++;
		hideChrome();
		root.toggleAttribute('data-fade-header', fadeHeader);
		hs.enter();
		const limit = performance.now() + (hs.opts.enterDuration + 2) * 1000;
		while (hs.state !== 'tunnel' && performance.now() < limit) await frame();
		await wait(FLASH_SETTLE);
		return true;
	}

	async function arrival(hs: Hyperspace, ready: PromiseLike<unknown> | undefined) {
		const landing = departures;
		try {
			await ready;
		} catch {
			// a skipped transition rejects `ready`; we still want to drop out of hyperspace
		}
		if (landing !== departures) return;
		hs.exit();
		await wait(CHROME_DELAY);
		if (landing === departures) showChrome();
	}

	function saveHandoff(phase: number) {
		try {
			sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), phase, fadeHeader: 'fadeHeader' in root.dataset }));
		} catch {
			// storage blocked: the next page just opens in open space
		}
	}

	return { handoff, revealed, departure, arrival, saveHandoff, showChrome };
})();
