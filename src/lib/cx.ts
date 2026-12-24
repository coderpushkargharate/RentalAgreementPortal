/** Join class names, skipping falsy values (server- and client-safe). */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
