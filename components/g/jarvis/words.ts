// The page's small wording helpers, shared by every part that counts things.

/** `n` and the word, singular for one: `plural(1, 'page')` is "1 page", `plural(3, 'to-do')` "3 to-dos". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
