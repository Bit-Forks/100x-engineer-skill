# Improve a real state

Before changing anything, name the problem a person will notice. “After applying a coupon I cannot tell which number I will pay” is actionable. “Make it pop” needs a visible hypothesis.

## One pass

1. Read `100x claude config get polish.passes` for a normal result or `100x claude config get polish.dudPasses` for a dud. For zero, record `100x claude run set polishPasses 0` and skip the pass. For more than one, use `references/polish-full.md` too. Choose the most important state and the tightest size.
2. Follow `references/shots.md` with label `pass-1-before` and the standard matrix. Inspect the contact sheet and actual PNGs. For every main screen, identify the primary action and the element competing with it.
3. Fix the hierarchy first. Align labels with values, reserve room for changing amounts and put the primary action where it stays reachable. Use one spacing scale and deliberate type sizes. Check keyboard focus, touch targets, empty states and long text. Keep a distinctive detail from `references/looks.md`.
4. Repeat the same approved capture with label `pass-1`. Compare both states at matching sizes. Inspect every broken finding and explain any remaining concern. Count actual improvements. A pass that makes the key action harder needs another correction.
5. Log the result with `100x claude log polish "Kept the total beside Apply" "The result was below the fold" "0 clipped buttons at 6 phone sizes" keep`, substituting measured facts. Set `100x claude run set polishPasses 1` to the number actually completed.

## Craft

Use original artwork or approved project assets. Work at the size people see. For an icon family keep one grid, line weight and optical center. Inspect the edge pixels at normal size and high density. Give loading, focus, error and success the same care as the first screen. Read the rendered text aloud. Replace a vague error with a way out.

For a command-line tool, polish the first command, defaults, help, output and recovery. Keep the actual redacted before and after in `.100x/loops/pass-1/notes.md`. See `references/finish.md` for the separate requirement for a real picture of the output.
