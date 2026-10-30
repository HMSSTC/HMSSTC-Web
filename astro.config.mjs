import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';

export default defineConfig({
    base: process.env.SITE_BASE || '/',
    integrations: [
        react(),
        tailwind(),
    ],
    markdown: {
        shikiConfig: {
            theme: 'github-dark',
        },
    },
});
