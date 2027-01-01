import { session } from '../features/session';
import type { Config } from '../shared/model';
Object.assign(window, {
  probe: (config: Config) => session(config, AbortSignal.timeout(60000), () => {}),
});
