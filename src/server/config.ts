import { loadConfig as load } from '../base/server/config.ts';

export const loadConfig = (env?: NodeJS.ProcessEnv) => load(env, 'Europe/Bratislava');
