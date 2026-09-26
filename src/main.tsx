import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
import { ThemeProvider } from "@/components/theme-provider.tsx";
import { TooltipProvider } from "@/components/ui/tooltip";
import App from "./App.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");

createRoot(root).render(
	<StrictMode>
		<ThemeProvider defaultTheme="dark" storageKey="jevon-theme">
			<TooltipProvider>
				<App />
			</TooltipProvider>
		</ThemeProvider>
	</StrictMode>,
);
