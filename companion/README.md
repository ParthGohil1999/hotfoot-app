# Wingman MCP Companion

Runs **stdio** MCP servers (`npx`, `uvx`) on your Mac/PC and exposes them to the Wingman phone over **streamable HTTP** on your LAN.

## Setup

```bash
cd companion
cp mcpServers.example.json mcpServers.json
# Edit mcpServers.json (command + args + optional autoStart)
node index.js --config mcpServers.json
```

The process prints:

- LAN URL: `http://192.168.x.x:3847/mcp?server=filesystem`
- Pairing token — paste into Wingman **MCP → Pairing token**

## Config shape

```json
{
  "mcpServers": {
    "my-server": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
      "autoStart": false
    }
  }
}
```

## Notes

- Phone and computer must be on the same Wi‑Fi (guest/VPN may block LAN).
- MCP configs are **never** synced to Firebase — token stays in SecureStore on the phone.
- Lazy start: stdio processes spawn on first `tools/list` or `tools/call`.
