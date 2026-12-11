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


## Event artwork

Four separate images were generated with built-in OpenAI ImageGen and encoded as full-resolution, 1536 × 1024 WebP files in [public/events](../public/events/).

Each prompt began with the same direction:

> Original photographic asset for a contemporary Indian independent ticketing website. Landscape 3:2 editorial image, suitable for cropping to a wide hero and square thumbnails. Realistic photojournalism, natural film texture, rich restrained grading, visible subject details, no typography, logos, watermarks, split panels or collage.

- [Concert](../public/events/concert.webp). Inside a large Mumbai warehouse converted into a concert venue at night. An anonymous electronic musician on a low stage, a packed crowd seen from behind, strong straight electric-blue lasers and amber beams cutting through light haze, real architectural steel rafters, bodies in silhouette. A wide handheld 24mm event photograph, atmospheric dark indigo with warm amber light on the center-right, crisp scene detail, authentic candid crowd. Keep the visual focus within the center half.
- [Conference](../public/events/conference.webp). Modern independent design conference in Bengaluru in a warm textured concrete auditorium. A speaker in a simple dark outfit on a low stage giving a talk, audience shoulders in foreground, broad natural daylight and one amber lamp, discreet stage furniture, no visible slides or lettering. Elevated candid editorial photography, warm clay, honey and subtle charcoal.
- [Sports](../public/events/sports.webp). Night football match in an intimate city stadium in Mumbai, photographed from the terraces. Fresh green pitch under crisp stadium floodlights, distant players in contrasting plain kits, spectators in lower corners, documentary photography, deep midnight navy and lively pitch green, no visible sponsorship or letters.
- [Theatre](../public/events/theatre.webp). Intimate theatre in Mumbai during an evening performance, a single performer in a pool of warm light on a wooden stage, audience just visible in silhouettes, wine-red velvet curtain, tactile moody stage photo, warm incandescent glow, artful framing without glamor retouching.
