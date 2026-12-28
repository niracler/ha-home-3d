# Separate Diorama from Card Config

Home Assistant Lovelace cards commonly flatten card metadata and content fields at the root level, which couples spatial configuration to host-only fields such as `type`, `height`, and dashboard display options. We nest the **Diorama** under `HakoniwaCardConfig.diorama` so the diorama configuration stays portable and directly reusable by standalone read-only hosts and schema tooling without field filtering.

## Considered Options

- **Flat Lovelace card config**: Saves one level of indentation in Home Assistant YAML, but exporting or reusing a **Diorama** outside Home Assistant would require stripping host-specific keys in code.
