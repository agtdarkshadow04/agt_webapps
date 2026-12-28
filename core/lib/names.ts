/** An environment variable of the app (CFG-2), e.g. `AGT_EXAMPLE_SETUP_PASSWORD` for the app `agt-example`. */
export const envName = (app: string, name: string): string => `${app.replaceAll('-', '_').toUpperCase()}_${name}`;
