import { use } from "react";
import type * as ChartLibrary from "recharts";

let library: Promise<typeof ChartLibrary> | undefined;

export function useChartLibrary() {
	library ??= import("recharts");
	return use(library);
}
