/** Whether a label holds a word too long for a narrow title or tile, where it would break between letters. */
export const hasLongWord = (label: string): boolean => /[\p{L}\p{N}]{10,}/u.test(label);
