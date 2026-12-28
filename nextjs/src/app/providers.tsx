"use client";

import { usePathname } from "next/navigation";
import { SessionProvider as NextAuthSessionProvider } from "next-auth/react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { isPrintPath } from "@/lib/print-chapter";
import { NotificationProvider } from "@/contexts/NotificationContext";
import { NotificationsStateProvider } from "@/components/NotificationsPanel";
import { ConfirmProvider } from "@/contexts/ConfirmContext";
import { AudioPlayerProvider } from "@/contexts/AudioPlayerContext";
import { BookNavProvider } from "@/contexts/BookNavContext";

export function SessionProvider({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	return (
		<NextAuthSessionProvider refetchOnWindowFocus={false} refetchInterval={0}>
			{/* The print page is always light; the saved preference is not touched.
          Set here because next-themes ignores a nested ThemeProvider. */}
			<NotificationsStateProvider>
				<NextThemesProvider
					attribute="class"
					defaultTheme="system"
					enableSystem
					forcedTheme={isPrintPath(pathname) ? "light" : undefined}
				>
					<NotificationProvider>
						<ConfirmProvider>
							<AudioPlayerProvider>
								<BookNavProvider>{children}</BookNavProvider>
							</AudioPlayerProvider>
						</ConfirmProvider>
					</NotificationProvider>
				</NextThemesProvider>
			</NotificationsStateProvider>
		</NextAuthSessionProvider>
	);
}
