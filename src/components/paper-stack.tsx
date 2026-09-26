import { play } from "cuelume";
import {
	type AnimationEvent,
	type CSSProperties,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import type { Snapshot } from "@/hooks/use-classifier";
import { comparisonSampleSize } from "@/lib/comparison-sample";
import type { DashboardMode } from "@/lib/dashboard-session";
import { cn } from "@/lib/utils";
import type { SourceRow } from "@/lib/workbook";

const number = new Intl.NumberFormat("en-US");

const stackLayers = 72;
const desktopLayerStep = 3.47;
const mobileLayerStep = 2.35;
const layerSlots = Array.from({ length: stackLayers }, (_, index) => ({
	id: `layer-${index}`,
	index,
}));
const backCards = [
	{ id: "back", x: -5, y: 5, tilt: -1.1 },
	{ id: "middle", x: 4, y: 3.5, tilt: 0.8 },
	{ id: "front", x: -2, y: 2, tilt: -0.35 },
];

type Point = { x: number; y: number };

function FlyingCard({
	message,
	stageRef,
	originRef,
	lastOriginRef,
	targetRef,
	onAnimationStart,
	onAnimationEnd,
}: {
	message: string;
	stageRef: RefObject<HTMLDivElement | null>;
	originRef: RefObject<HTMLDivElement | null>;
	lastOriginRef: RefObject<Point | null>;
	targetRef: RefObject<HTMLDivElement | null>;
	onAnimationStart: (event: AnimationEvent<HTMLDivElement>) => void;
	onAnimationEnd: (event: AnimationEvent<HTMLDivElement>) => void;
}) {
	const cardRef = useRef<HTMLDivElement>(null);
	const [finished, setFinished] = useState(false);

	useLayoutEffect(() => {
		const card = cardRef.current;
		const stage = stageRef.current?.getBoundingClientRect();
		const origin = originRef.current?.getBoundingClientRect();
		const target = targetRef.current?.getBoundingClientRect();
		const start = origin
			? { x: origin.left + origin.width / 2, y: origin.top + origin.height / 2 }
			: lastOriginRef.current;
		if (!card || !stage || !start || !target) return;

		card.style.left = `${start.x - stage.left - card.offsetWidth / 2}px`;
		card.style.top = `${start.y - stage.top - card.offsetHeight / 2}px`;
		card.style.setProperty(
			"--flight-x",
			`${target.left + target.width / 2 - start.x}px`,
		);
		card.style.setProperty(
			"--flight-y",
			`${target.top + target.height / 2 - start.y}px`,
		);
		card.style.visibility = "visible";
	}, [stageRef, originRef, lastOriginRef, targetRef]);

	if (finished) return null;

	return (
		<Card
			ref={cardRef}
			className="paper-card paper-flying"
			aria-hidden="true"
			onAnimationStart={onAnimationStart}
			onAnimationEnd={(event) => {
				if (
					event.target !== event.currentTarget ||
					!event.animationName.startsWith("paper-fly")
				) {
					return;
				}
				onAnimationEnd(event);
				setFinished(true);
			}}
		>
			<CardHeader>
				<CardTitle>{message}</CardTitle>
			</CardHeader>
		</Card>
	);
}

export function PaperStack({
	rows,
	snapshots,
	mode,
	jevTarget,
	difyTarget,
	running,
	onTopCardLanded,
}: {
	rows: SourceRow[];
	snapshots: { jev: Snapshot; dify: Snapshot };
	mode: DashboardMode;
	jevTarget: RefObject<HTMLDivElement | null>;
	difyTarget: RefObject<HTMLDivElement | null>;
	running: boolean;
	onTopCardLanded: () => void;
}) {
	const stageRef = useRef<HTMLDivElement>(null);
	const originRef = useRef<HTMLDivElement>(null);
	const lastOriginRef = useRef<Point | null>(null);
	const lastFlightSoundAt = useRef(-Infinity);
	const lastFlightTickAt = useRef(-Infinity);
	const processed =
		mode === "compare"
			? Math.min(snapshots.jev.processed, snapshots.dify.processed)
			: snapshots.jev.processed;
	const remaining = Math.max(rows.length - processed, 0);
	const backCount = rows.length
		? Math.min(Math.max(remaining - 1, 0), backCards.length)
		: backCards.length;
	const layers = rows.length
		? Math.min(
				Math.round(Math.sqrt(remaining / comparisonSampleSize) * stackLayers),
				stackLayers,
			)
		: stackLayers;
	useLayoutEffect(() => {
		if (!rows.length || processed === rows.length) return;
		const rememberOrigin = () => {
			const origin = originRef.current?.getBoundingClientRect();
			if (origin) {
				lastOriginRef.current = {
					x: origin.left + origin.width / 2,
					y: origin.top + origin.height / 2,
				};
			}
		};
		rememberOrigin();
		window.addEventListener("resize", rememberOrigin);
		return () => window.removeEventListener("resize", rememberOrigin);
	}, [rows.length, processed]);
	const flights = [
		...snapshots.jev.flights.map((flight) => ({
			...flight,
			provider: "jev" as const,
		})),
		...(mode === "compare"
			? snapshots.dify.flights.map((flight) => ({
					...flight,
					provider: "dify" as const,
				}))
			: []),
	];
	return (
		<div
			ref={stageRef}
			className="paper-stage paper-stage-animated"
			style={
				{
					"--stack-depth-desktop": `${layers * desktopLayerStep}px`,
					"--stack-depth-mobile": `${layers * mobileLayerStep}px`,
				} as CSSProperties
			}
		>
			<span className="sr-only">
				{number.format(remaining)} messages remaining
			</span>
			<div className="paper-stack" aria-hidden="true">
				{layerSlots.slice(0, layers).map(({ id, index }) => {
					const dropProgress = (index / Math.max(layers - 1, 1)) ** 2;
					const lowerWeight = 1 - (index / (stackLayers - 1)) * 0.55;
					const layerX =
						(Math.sin(index * 0.27) * 2.7 + Math.sin(index * 2.47) * 1.4) *
						lowerWeight;
					const layerTilt =
						(Math.sin(index * 0.31 + 0.7) + Math.sin(index * 2.11) * 0.24) *
						lowerWeight;
					const layerRise =
						(Math.sin(index * 1.69) * 0.65 + Math.sin(index * 0.47) * 0.25) *
						lowerWeight;
					return (
						<span
							key={id}
							className="paper-layer paper-layer-dropping"
							style={
								{
									"--layer-bottom-desktop": `${(index * desktopLayerStep + layerRise).toFixed(2)}px`,
									"--layer-bottom-mobile": `${(index * mobileLayerStep + layerRise * 0.65).toFixed(2)}px`,
									"--layer-x": `${layerX.toFixed(2)}px`,
									"--layer-tilt": `${layerTilt.toFixed(2)}deg`,
									"--drop-y-desktop": `${(-layers * desktopLayerStep * 0.65 * dropProgress).toFixed(2)}px`,
									"--drop-y-mobile": `${(-layers * mobileLayerStep * 0.65 * dropProgress).toFixed(2)}px`,
									"--drop-delay": `${(index * 1.5).toFixed(1)}ms`,
								} as CSSProperties
							}
						/>
					);
				})}
			</div>
			{(rows.length === 0 || remaining > 0) && (
				<div className="paper-fan" aria-hidden="true">
					{backCards.slice(0, backCount).map((card, index) => (
						<span
							key={card.id}
							className="paper-card paper-back-card"
							style={
								{
									"--back-x": `${card.x}px`,
									"--back-y": `${card.y}px`,
									"--back-tilt": `${card.tilt}deg`,
									"--back-delay": `${80 + index * 30}ms`,
								} as CSSProperties
							}
						/>
					))}
					{rows.length === 0 && (
						<Card
							className="paper-card paper-fan-card paper-cap"
							style={
								{
									zIndex: 1,
									"--fan-x": "0px",
									"--fan-y": "0px",
									"--fan-tilt": "-0.7deg",
								} as CSSProperties
							}
						/>
					)}
					{[0, 1, 2, 3]
						.filter(
							(offset) =>
								offset < remaining &&
								(offset === 0 || (running && processed > 0)),
						)
						.map((offset) => {
							const row = rows[Math.min(processed + offset, rows.length - 1)];
							const fan = [
								{ x: 0, y: 0, tilt: -0.7 },
								{ x: 25, y: -14, tilt: 1.1 },
								{ x: 51, y: -19, tilt: -1.4 },
								{ x: 77, y: -23, tilt: 0.8 },
							][offset];
							return (
								<Card
									key={offset}
									ref={offset === 0 ? originRef : undefined}
									className={cn(
										"paper-card paper-fan-card",
										offset === 0 ? "paper-cap" : "paper-peeling",
									)}
									onAnimationEnd={
										offset === 0
											? (event) => {
													if (
														event.target === event.currentTarget &&
														event.animationName === "paper-cap-drop"
													) {
														onTopCardLanded();
													}
												}
											: undefined
									}
									style={
										{
											zIndex: offset + 1,
											"--fan-x": `${fan.x}px`,
											"--fan-y": `${fan.y}px`,
											"--fan-tilt": `${fan.tilt}deg`,
											"--peel-delay": `${offset * 40}ms`,
										} as CSSProperties
									}
								>
									<CardHeader>
										<CardTitle>{row.message}</CardTitle>
									</CardHeader>
								</Card>
							);
						})}
				</div>
			)}
			{running &&
				flights.map((flight) => {
					return (
						<FlyingCard
							key={`${flight.provider}-${flight.id}`}
							message={flight.message}
							stageRef={stageRef}
							originRef={originRef}
							lastOriginRef={lastOriginRef}
							targetRef={flight.provider === "jev" ? jevTarget : difyTarget}
							onAnimationStart={(event) => {
								if (
									event.target !== event.currentTarget ||
									!event.animationName.startsWith("paper-fly")
								) {
									return;
								}
								const now = performance.now();
								if (now - lastFlightSoundAt.current < 350) return;
								lastFlightSoundAt.current = now;
								play("page", { volume: 0.14 });
							}}
							onAnimationEnd={(event) => {
								if (
									event.target !== event.currentTarget ||
									!event.animationName.startsWith("paper-fly")
								) {
									return;
								}
								const now = performance.now();
								if (now - lastFlightTickAt.current < 350) return;
								lastFlightTickAt.current = now;
								play("tick", { volume: 0.1 });
							}}
						/>
					);
				})}
		</div>
	);
}
