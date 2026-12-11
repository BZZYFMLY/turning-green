# Gameplay requirements

This page outlines the requirements that submitted games must meet to ensure a high-quality game experience. While we are not looking for the "perfect" game, our goal is to help players discover your well-crafted game without encountering inappropriate or subpar content. Only games that prioritize quality and gameplay will be allowed on the platform. Developers who repeatedly submit non-compliant games may face restrictions on future submissions.

Our quality guidelines are inspired by the [Facebook games](https://www.facebook.com/fbgaminghome/developers/instant-games/best-practices-game-submissions).

## Basic Gameplay Requirements

[Basic Implementation](https://docs.crazygames.com/requirements/intro)

Our team performs several visual and functional checks on each submitted game. Ensure your game meets the following criteria:

- **Readable Content:** Text and images must be legible on devices with a `devicePixelRatio:1`, on responsive iframe sizes (16x9 ratio) and mobile screens (if applicable). These are the most important iframe sizes for our audience:
  - `907 x 510 px` (desktop - non-fullscreen)
  - `1216 x 684 px` (desktop - non-fullscreen)
  - `1077 x 606 px` (desktop - non-fullscreen)
  - `821 x 462 px` (desktop - non-fullscreen)
  - `1366 x 768 px` (desktop - fullscreen)
  - `1920 x 1080 px` (desktop - fullscreen)
  - `1536 x 864 px` (desktop - fullscreen)
  - `1280 x 720 px` (desktop - fullscreen)
  - `800 x 450 px` (mobile)
  - `1080 x 607 px` (tablet)
- **Consistent Physics:** The game's physics must perform consistently across different monitor refresh rates (e.g. 144 Hz, 165 Hz)
- **Language Support:**
  - The game must have English localization
  - If translations are included, they should be accurate and of high quality. The game should use the user's language based on `locale` info provided through the [system info method](https://docs.crazygames.com/sdk/user/#system-info) in our SDK, and if not available/set fallback to English.
- **Intuitive controls:** The game should have intuitive controls on different types of devices. Have a look at the section about [restricted keys](https://docs.crazygames.com/requirements/quality#restricted-keys)
- **Smooth Performance:** The game must load quickly and play seamlessly without errors or crashes
- **Originality:** Game names, assets, and overall content should exhibit originality
- **Fullscreen Functionality:** Fullscreen mode is automatically provided by CrazyGames. Custom in-game fullscreen buttons are prohibited, as they can interfere with other features (e.g. monetization).
- **No Cross-Promotion:** The game should not include cross-promotions for external or internal games/platforms.
  - Exception: Privacy Policy and Terms and Conditions if applicable. Check [requirements intro](https://docs.crazygames.com/requirements/technical/#user-consent) for details.
  - Following exceptions are allowed as long as these are not a main CTA on the menu :
    - Community links (discord, dev website, ...) are allowed on the game menu only as long they don’t lead directly to a playable web version
    - Game Store (Epic, Steam, ...) links to the game on desktop games only on main menu or at the end of a demo game
    - Backlinks to CG home or category page are accepted but not promoted
    - Links to other game(s) in the same series of games (e.g. Horror Tale 1, 2, 3, …)
  - App Store links are never allowed in-game, and should use the configurable game metadata fields in our Developer Portal
- **Suited for minors:** CrazyGames is a website for an audience aged 13 or more. Your game must be [PEGI 12](https://pegi.info/what-do-the-labels-mean) compliant.
  - We host a standalone website dedicated for [kids games](https://kids.crazygames.com), yet note that monetization is disabled on that domain.

## Full Gameplay Requirements

[Full Implementation](https://docs.crazygames.com/requirements/intro)

These additional requirements are mandatory for full implementations:

- Games should land new users in gameplay immediately.
- If this is not feasible given the game specifics, a maximum of 1 click is allowed.

## Additional Quality Guidelines

Guideline

Have a look at our [Quality Guidelines](https://docs.crazygames.com/requirements/quality) for more suggestions and best practices on how to publish a succesful game, covering onboarding and other principles. These are not mandatory but strongly recommended.
