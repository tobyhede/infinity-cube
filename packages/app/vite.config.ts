import { defineConfig } from 'vite';
import { postgresViteConfig } from './database-vite-config';

export default defineConfig(postgresViteConfig());
