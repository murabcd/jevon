import { Settings2 } from "lucide-react";
import { Popover } from "radix-ui";
import { Input } from "@/components/ui/input";
import { maxComparisonSampleSize } from "@/lib/comparison-sample";

export function SampleSettings({
	sampleSize,
	canChangeSampleSize,
	needsReupload,
	hasFile,
	running,
	onSampleSizeChange,
	onUpload,
}: {
	sampleSize: number;
	canChangeSampleSize: boolean;
	needsReupload: boolean;
	hasFile: boolean;
	running: boolean;
	onSampleSizeChange: (size: number) => void;
	onUpload: () => void;
}) {
	return (
		<Popover.Root>
			<Popover.Trigger asChild>
				<button
					type="button"
					className="sample-settings-trigger"
					aria-label="Sample settings"
					title="Sample settings"
				>
					<Settings2 aria-hidden="true" />
				</button>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Content
					className="sample-settings-popover"
					align="end"
					sideOffset={8}
				>
					<label htmlFor="sample-size-input">
						<span>Sample size</span>
						<Input
							id="sample-size-input"
							key={sampleSize}
							type="text"
							inputMode="numeric"
							pattern="[0-9]*"
							maxLength={5}
							className="w-[76px] text-center"
							defaultValue={sampleSize}
							disabled={!canChangeSampleSize}
							onKeyDown={(event) => {
								if (event.key === "Enter") event.currentTarget.blur();
							}}
							onBlur={(event) => {
								const raw = event.currentTarget.value.trim();
								const value = Number(raw);
								if (
									/^\d{1,5}$/.test(raw) &&
									Number.isInteger(value) &&
									value >= 1 &&
									value <= maxComparisonSampleSize
								) {
									onSampleSizeChange(value);
								} else {
									event.currentTarget.value = String(sampleSize);
								}
							}}
						/>
					</label>
					<p className="sample-settings-note">
						{running
							? "Stop the run to change the sample size."
							: needsReupload
								? "Re-upload to apply this size."
								: "Maximum messages to select from the workbook."}
					</p>
					{hasFile && needsReupload && !running && (
						<Popover.Close asChild>
							<button
								type="button"
								className="sample-settings-upload"
								onClick={onUpload}
							>
								Re-upload workbook
							</button>
						</Popover.Close>
					)}
				</Popover.Content>
			</Popover.Portal>
		</Popover.Root>
	);
}
