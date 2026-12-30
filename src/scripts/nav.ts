// Link click -> hyperspace -> navigate. The next page picks the jump up in hyper.ts / jump.ts.
import { hs, prismPhase } from './hyper';
import { arrival, departure, handoff, revealed, saveHandoff, showChrome } from './jump';

(() => {
	let target: string | null = null; // where the jump in progress is headed
	let jump = 0; // only the latest click gets to navigate
	let navigating = false; // location.href is set and the next page is loading

	// arrived mid-jump: drop out of the tunnel as the avatar starts to move
	if (handoff) arrival(hs, revealed.then((transition) => transition?.ready));

	function prefetch(href: string) {
		const link = document.createElement('link');
		link.rel = 'prefetch';
		link.href = href;
		document.head.append(link);
	}

	// A running view transition swallows hit testing, so clicks land on <html>.
	// Find the link under the pointer by position instead.
	function linkAt(x: number, y: number) {
		return [...document.links].find((a) => {
			const r = a.getBoundingClientRect();
			return (
				x >= r.left && x < r.right && y >= r.top && y < r.bottom &&
				a.checkVisibility({ opacityProperty: true }) &&
				getComputedStyle(a).pointerEvents !== 'none'
			);
		});
	}

	document.addEventListener('click', async (e) => {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		const a = e.target === document.documentElement
			? linkAt(e.clientX, e.clientY)
			: (e.target as Element).closest<HTMLAnchorElement>('a[href]');
		if (!a || a.target || a.origin !== location.origin || (a.href === location.href && !target)) return;

		e.preventDefault();
		if (a.href === target) return;
		if (navigating) window.stop(); // drop the page we're no longer headed to
		navigating = false;
		const id = ++jump;

		// mid-jump, the current page's link calls the jump off rather than reloading
		if (a.href === location.href) {
			target = null;
			showChrome();
			hs.exit();
			return;
		}

		target = a.href;
		prefetch(target); // warm while we're in the tunnel so the new page is ready when we land
		const fromHome = document.body.dataset.page === 'home';
		const jumped = await departure(hs, { fadeHeader: fromHome || a.pathname === '/' });
		if (id !== jump) return; // another link was clicked in the meantime
		if (jumped) saveHandoff(prismPhase());
		navigating = true;
		location.href = target;
	});

	// back/forward can restore this page from the bfcache still in the tunnel
	addEventListener('pageshow', (e) => {
		if (!e.persisted) return;
		target = null;
		navigating = false;
		jump++;
		showChrome();
		if (hs.inHyperspace) hs.exit();
	});
})();
