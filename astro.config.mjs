// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
	// served from the root of the custom domain, so no `base`
	site: 'https://mikebohman.dev',
	redirects: {
		'/work': '/experience',
	},
});
