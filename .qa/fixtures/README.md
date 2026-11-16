# Math-renderer fixtures

`mispaired.md`, `unbalanced-dollar.md`, `bracket-stray.md` are mangled-prone
answers shaped like the one in `.qa/shots/ws2-4-d.png`. `real-flint.md`,
`real-compound.md`, `real-particle.md` are verbatim `response` strings captured
from `POST /api/chat` on 2026-11-16 (raw JSON kept as `raw-api-{1,2,3}.json`).
No API key is stored here.

## Problematic raw snippet (the delimiter shift in `mispaired.md`)

```
Plug into the formula

\[
\[
\text{SI} = \frac{10,000 \times 8 \times 3}{100}
\]

3. **Calculate**

\[
\text{SI} = \frac{240,000}{100} = ₹2,400
\]

4. **Find the Amount**

\[
A = P + \text{SI} = 10,000 + 2,400 = ₹12,400
--- ## Quick Check - **Year 1 interest:** $10,000 \times 0.08 = ₹800$ ...
```

The duplicated `\[` makes the first `\]` close the wrong opener: an empty
display box, the real formula as plain text, then list items `3. **Calculate**`
and `4. **Find the Amount**` inside KaTeX boxes, and a raw `--- ## ...`
paragraph after the final unclosed `\[` is dropped. The fix pairs display math
line-aware and refuses to let list/heading/`**` lines into a math block.
