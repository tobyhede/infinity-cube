# A Map entry keeps the Resource’s border

Status: accepted
Date: 2026-12-14
Refines: 0139, 0142
Related: 0122, 0135

An author can emphasise a Resource on one Map and leave it quiet on another. Storing the border on the Resource would change both Maps. Putting it in plugin Map content would make every plugin responsible for a choice the host draws.

## Decision

**The Map entry may carry a complete `border`.** It holds `shown` (a boolean), `width` (thin, medium or thick), `style` (solid, dashed or dotted) and `opacity` (0, 25, 50, 75 or 100 percent). Graph membership still determines colour. An Edit changes only that entry and applies immediately. Escape dismisses the menu and keeps the Edit.

**Absence keeps the existing drawing rules.** Opening the menu reads the unselected appearance at rest without writing anything. The initial width is medium and opacity is 100%. A Reference starts shown and dotted, a graphless Image hidden and solid, and other placements shown and solid. The first explicit choice saves all four values, even when they match the defaults at rest. Graph membership changes leave those values alone. For example, an explicitly dotted Reference stays dotted on hover or selection. Choosing the same four stored values again is unchanged and writes nothing. A graphless Image can show a border and keep its transparent face.

**Hiding the border changes only its paint.** When hidden, effective opacity is zero. Storing zero in place of the chosen opacity would lose the value to restore. A shown border at zero opacity stays shown through a save and reload. The host keeps the rect, content inset, hit area, handles and attached Edge endpoints fixed across all choices.

**Selection has its own stroke.** Repeating the authored stroke as in ADR 0139 would make selection disappear at zero opacity. In every theme the host draws a solid ring outside the Shape in the resolved colour at full opacity and the default ring thickness. The thin rectangular resize frame for a selected non-rectangular Shape remains separate (ADR 0122). Deselecting removes both selection marks and leaves the authored border alone.
