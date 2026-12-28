# Solar-Driven Washi UI and Native Home Assistant `more-info` Delegation

To preserve the tactile miniature-model atmosphere of a **Hakoniwa Card** without duplicating Home Assistant's domain-specific device controls, the card UI follows two architectural rules:

1. **Solar-driven interior surface, HA-native outer frame**: The outer `<ha-card>` shell inherits Home Assistant's card border radius, border, and shadow tokens so it aligns cleanly with neighboring dashboard cards. Inside the card, floating chrome (**Control Dock**, **Status Drawer**, and **Device Markers**) adapts to the **Diorama**'s real solar phase—warm washi paper with charcoal ink during daylight and warm charcoal stone with bone ink at night (or an explicit `theme_mode` override)—rather than following Home Assistant's static light/dark toggle.
2. **Direct control with native `hass-more-info` delegation**: Tapping a bound node executes its resolved action directly (with a native `<dialog>` confirmation step for `switch.*` per ADR-0003). Fine-grained controls (brightness, color temperature, HVAC temperature/mode, fan speed, history) are delegated to Home Assistant's native `hass-more-info` event via long-press or the **Status Drawer** detail action rather than rebuilt inside the card.

## Considered Options

- **Follow Home Assistant's global light/dark theme for overlays**: Simpler CSS token forwarding, but produces jarring mismatches such as dark overlays over a sunlit paper diorama or bright white drawers over a night scene.
- **In-card custom control popovers for every entity domain**: Adds thousands of lines of custom sliders and picker widgets that drift behind Home Assistant's native `more-info` dialogs.
