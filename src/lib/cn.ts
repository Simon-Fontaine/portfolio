import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Joins class names; the last of two conflicting utilities wins. */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
