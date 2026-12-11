# Afterhours visual design

The interface takes its type hierarchy from concert posters and its event list from a printed program. The featured event leads with its name, time, venue and booking action. The lineup uses aligned dates and ticket prices, so readers can scan the schedule without opening each listing.

## Visual tokens

| Role | Value |
| --- | --- |
| Page and panel | Paper `#f5f3ee`, near-white `#fffdf9` |
| Text | Ink `#21202b`, secondary `#595765` |
| Featured poster and primary action | Indigo `#24203b` and `#272347` |
| Featured call to action and lens tint | Periwinkle `#d6d2ff` |
| Text hierarchy | Archivo Narrow for event titles and dates, DM Sans for reading and controls, monospace for brief schedule labels |

The desktop poster pairs an indigo information panel with full-bleed photography. Phones put the image above the event details and move the row price and action below the event metadata. The new favicon uses the same ticket mark as the navigation.

## Glass and motion

The supplied Liquid Glass demo uses a bright circular rim and a specular highlight to suggest depth. Its repository describes a WebGL2 renderer and CSS fallback. The Afterhours implementation uses a small, original radial displacement texture for the date lens, concentric highlights and translucent navigation. Native dialogs use a frosted backdrop and keep text, forms and focus indicators legible. [Liquid Glass live demo](https://liquidglass.onemorethink.dev/) · [Liquid Glass repository](https://github.com/bilalgursen/liquid-glass)

The date lens supports an SVG displacement filter where available, a standard CSS blur in supporting browsers, and a tinted fill without backdrop filters. High-contrast preferences use an opaque background, and reduced-motion preferences turn off the dialog entrance, confirmation animation and hover transitions.

[Desktop preview](screenshots/discover-desktop.png) · [Mobile preview](screenshots/discover-mobile.png) · [Checkout preview](screenshots/ticket-checkout.png)
