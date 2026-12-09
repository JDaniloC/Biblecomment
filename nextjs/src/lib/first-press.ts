/**
 * Runs `action` for one press only. The second of a double press or tap is
 * ignored: by then something else may be under the pointer, such as the next
 * row of a list or the button of a question. The keyboard counts as a first
 * press (`detail` 0).
 */
export function firstPressOnly<Press extends { detail: number }>(
	action: (press: Press) => void,
) {
	return (press: Press) => {
		if (press.detail > 1) return;
		action(press);
	};
}
