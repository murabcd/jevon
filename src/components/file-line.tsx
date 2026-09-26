import { play } from "cuelume";
import { Play, RotateCcw, Square, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DashboardMode } from "@/lib/dashboard-session";

const number = new Intl.NumberFormat("en-US");

function ActionTooltip({
	label,
	children,
	onClick,
	disabled = false,
	className,
}: {
	label: string;
	children: ReactNode;
	onClick: () => void;
	disabled?: boolean;
	className?: string;
}) {
	const button = (
		<Button
			variant="ghost"
			size="sm"
			className={className}
			aria-label={label}
			onClick={() => {
				play("press", { volume: 0.2 });
				onClick();
			}}
			disabled={disabled}
		>
			{children}
		</Button>
	);

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				{disabled ? <span className="inline-flex">{button}</span> : button}
			</TooltipTrigger>
			<TooltipContent side="top">{label}</TooltipContent>
		</Tooltip>
	);
}

export function FileLine({
	fileName,
	mode,
	sampled,
	available,
	running,
	canStart,
	onUpload,
	onReset,
	onStop,
	onStart,
}: {
	fileName: string | null;
	mode: DashboardMode;
	sampled: number;
	available: number;
	running: boolean;
	canStart: boolean;
	onUpload: () => void;
	onReset: () => void;
	onStop: () => void;
	onStart: () => void;
}) {
	return (
		<div className="file-line">
			<span className="file-label">{fileName ?? "Excel file"}</span>
			<span>
				· {number.format(sampled)} of {number.format(available)} sampled
			</span>
			<div className="file-actions">
				<ActionTooltip
					label="Upload Excel file"
					onClick={onUpload}
					disabled={running}
				>
					<Upload data-icon="inline-start" />
				</ActionTooltip>
				{fileName && !running && (
					<ActionTooltip label="Reset dashboard" onClick={onReset}>
						<RotateCcw data-icon="inline-start" />
					</ActionTooltip>
				)}
				{sampled > 0 &&
					(running ? (
						<ActionTooltip
							label={mode === "compare" ? "Stop comparison" : "Stop sorting"}
							className="stop-button"
							onClick={onStop}
						>
							<Square data-icon="inline-start" />
							Stop
						</ActionTooltip>
					) : (
						<ActionTooltip
							label={mode === "compare" ? "Start comparison" : "Sort with Jev"}
							onClick={onStart}
							disabled={!canStart}
						>
							<Play data-icon="inline-start" />
						</ActionTooltip>
					))}
			</div>
		</div>
	);
}
