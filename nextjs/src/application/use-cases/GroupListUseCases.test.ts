import { beforeEach, describe, expect, it } from "vitest";
import { ListMyGroupsUseCase } from "./GroupListUseCases";
import {
	makeCommunityRepo,
	makeFollowRepo,
	makeMembershipRepo,
} from "./__fakes__/communityRepos";

const communities = makeCommunityRepo();
const memberships = makeMembershipRepo();
const follows = makeFollowRepo();

const mine = async (userId: string) => {
	const groups = await new ListMyGroupsUseCase(
		communities,
		memberships,
		follows,
	).execute(userId);
	return groups.map(({ community, following, status }) => [
		community.slug,
		following,
		status,
	]);
};

beforeEach(async () => {
	communities._items.clear();
	memberships._rows.clear();
	follows._rows.clear();
	const ids: Record<string, string> = {};
	for (const slug of ["seguido", "participo", "pedido", "alheio"]) {
		const created = await communities.create({
			slug,
			name: slug,
			description: "",
			createdBy: "u-outra",
		});
		ids[slug] = created._id ?? "";
	}
	await follows.follow("u-lia", ids.seguido);
	await memberships.seedCreator("u-lia", ids.participo);
	await follows.follow("u-lia", ids.participo);
	await memberships.createRequest("u-lia", ids.pedido);
	await memberships.createRequest("u-davi", ids.alheio);
});

describe("the groups of a person", () => {
	it("are the ones on their list and the ones they asked to join", async () => {
		const groups = await mine("u-lia");

		expect(groups).toHaveLength(3);
		expect(groups).toEqual(
			expect.arrayContaining([
				["seguido", true, "none"],
				["participo", true, "approved"],
				["pedido", false, "pending"],
			]),
		);
	});

	it("are none for who has neither", async () => {
		expect(await mine("u-nova")).toEqual([]);
	});
});
