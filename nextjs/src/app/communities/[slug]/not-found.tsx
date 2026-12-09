import Link from "next/link";
import { auth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { buttonClass } from "@/components/Button";
import { InsideBookNav } from "@/contexts/BookNavContext";

/** Shown for the address of a group that is not there. */
export default async function GroupNotFound() {
	const session = await auth();
	const viewer = session?.user
		? {
				name: session.user.name ?? session.user.username,
				username: session.user.username,
				email: session.user.email,
				moderator: session.user.moderator,
			}
		: null;

	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-950">
			{/* As in the site's 404: the header needs the root layout's
			    providers. */}
			<InsideBookNav>
				<AppHeader user={viewer} />
			</InsideBookNav>

			<main id="main-content" className="max-w-xl mx-auto px-4 py-10">
				<div
					data-testid="group-not-found"
					className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-8 text-center"
				>
					<h1 className="font-lora text-[22px] sm:text-[27px] leading-tight font-bold text-slate-800 dark:text-slate-100">
						Grupo não encontrado
					</h1>
					<p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">
						Este grupo não existe mais ou o endereço está errado.
					</p>
					<Link
						href="/communities"
						className={buttonClass({
							variant: "primary",
							size: "md",
							className: "inline-block mt-5 transition",
						})}
					>
						Ver os grupos
					</Link>
				</div>
			</main>
		</div>
	);
}
