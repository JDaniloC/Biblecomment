"use client";

import { useEffect, useState } from "react";
import type { Book } from "@/domain/entities/Book";

// One request per page load, shared by the header button, the panel and the arrows.
let request: Promise<Book[]> | null = null;

function loadBooks(): Promise<Book[]> {
  request ??= fetch("/api/books")
    .then((res) => {
      if (!res.ok) throw new Error(`GET /api/books -> ${res.status}`);
      return res.json();
    })
    // Tolerates the legacy bare array a stale service-worker cache may still hold.
    .then((data: { books: Book[] } | Book[]) => (Array.isArray(data) ? data : data.books))
    .catch((err) => {
      request = null; // the next caller tries again
      throw err;
    });
  return request;
}

/** The books in Bible order; empty until they arrive. */
export function useBooks(enabled = true): { books: Book[]; failed: boolean } {
  const [books, setBooks] = useState<Book[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadBooks().then(
      (list) => {
        if (!active) return;
        setBooks(list);
        setFailed(false);
      },
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [enabled]);

  return { books, failed };
}
