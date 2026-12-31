type Page = 'home' | 'about' | 'experience';

interface Handoff {
	ts: number;
	phase: number;
	fadeHeader: boolean;
}

interface Window {
	// set by the inline <head> script in BaseLayout.astro
	hsBoot: {
		key: string;
		handoff: Handoff | null;
		revealed: Promise<ViewTransition | null>;
	};
}
