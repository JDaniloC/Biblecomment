"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { useNotification } from "@/contexts/NotificationContext";
import { canPrintHere } from "@/lib/print-chapter";

/**
 * The print button, or what to do where printing is not possible. The shipping
 * Android app and the iPhone home-screen icon were not verified to print, so the
 * way out through a browser is always written below the button.
 */
export function PrintActions() {
	const { handleNotification } = useNotification();
	// Both depend on the browser, so they are set after the first paint.
	const [blocked, setBlocked] = useState(false);
	// Written out only when the reader may have to copy it by hand.
	const [address, setAddress] = useState("");

	useEffect(() => {
		if (
			canPrintHere(navigator.userAgent) &&
			typeof window.print === "function"
		) {
			return;
		}
		setBlocked(true);
		setAddress(window.location.href);
	}, []);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			handleNotification("success", "Endereço copiado.");
		} catch {
			setAddress(window.location.href);
			handleNotification("error", "Não foi possível copiar o endereço.");
		}
	};

	return (
		<div className="mt-4">
			{blocked ? (
				<p role="status" className="text-sm font-semibold">
					Este aplicativo não consegue imprimir. Copie o endereço abaixo e abra
					no Chrome ou no Safari.
				</p>
			) : (
				<>
					<Button
						type="button"
						variant="primary"
						size="md"
						onClick={() => window.print()}
					>
						Imprimir ou salvar em PDF
					</Button>
					<p className="mt-2 text-sm text-slate-600">
						Para salvar em PDF, escolha “Salvar como PDF” na janela de impressão
						(no iPhone, use o botão de compartilhar dessa janela). Se nada
						abrir, copie o endereço e abra no Chrome ou no Safari.
					</p>
				</>
			)}
			{address && (
				<p className="mt-2 text-sm break-all select-all">{address}</p>
			)}
			<Button
				type="button"
				variant="secondary"
				size="sm"
				className="mt-2 border"
				onClick={copy}
			>
				Copiar endereço
			</Button>
		</div>
	);
}
