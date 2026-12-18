/**
 * now() and today() stay current wherever a formula result is shown.
 * The displayed minute changes once a minute, so the clock moves then.
 */

let tick = $state(Date.now());
let watchers = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

export function formulaUsesLiveClock(source: string): boolean {
	return /\b(?:now|today)\s*\(/.test(source);
}

function arm() {
	tick = Date.now();
	const wait = Math.max(1, 60_000 - (tick % 60_000));
	timer = setTimeout(arm, wait);
}

function start() {
	if (timer) return;
	arm();
}

function stop() {
	if (timer) clearTimeout(timer);
	timer = null;
}

/**
 * The current instant. Reading the pulse inside a derived subscribes that
 * derived, and the value itself is the time at evaluation.
 */
export function formulaLiveNow(): Date {
	void tick;
	return new Date();
}

/**
 * Keep the shared clock running while this formula calls now() or today().
 * Call during component init. The returned function reads the clock.
 */
export function useFormulaClock(readSource: () => string): () => Date {
	$effect(() => {
		if (!formulaUsesLiveClock(readSource())) return;
		watchers += 1;
		start();
		return () => {
			watchers -= 1;
			if (watchers <= 0) {
				watchers = 0;
				stop();
			}
		};
	});
	return formulaLiveNow;
}
