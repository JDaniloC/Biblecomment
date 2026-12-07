import type { ChapterId } from "@/lib/citations";

export interface ICitationRepository {
	/**
	 * verseKey -> ids of the comments that cite the verse. May be a few minutes
	 * old: the caller checks each comment as it is now.
	 */
	index(): Promise<Record<string, string[]>>;
	/** chapterKey -> number of the last verse, for the chapters that exist. */
	lastVerses(chapters: ChapterId[]): Promise<Map<string, number>>;
}
