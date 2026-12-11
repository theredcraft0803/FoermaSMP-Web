export const BASE = window.location.pathname.replace(/admin\/?$/, '').replace(/\/?$/, '/');

export const withBase = (path: string) => BASE + path.replace(/^\//, '');
