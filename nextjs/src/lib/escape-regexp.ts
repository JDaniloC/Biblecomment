/**
 * Escape a user string so it is treated as a literal inside a RegExp. Every
 * pattern built from outside text goes through here, including the ones sent to
 * the database, which takes no pattern holding a null character: that one is
 * written as its escape.
 */
export function escapeRegExp(input: string): string {
	return input
		.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
		.replaceAll("\u0000", "\\x00");
}
