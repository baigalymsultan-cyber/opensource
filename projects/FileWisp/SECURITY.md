# Security Policy

## Reporting a vulnerability

Open a private security advisory via GitHub ("Security" → "Report a vulnerability"),
or contact the maintainer directly at baigalymsultan@gmail.com. Please don't disclose
publicly until a fix is released. You can expect a response within 7 days.

## Scope and honest threat model

FileWisp transfers files over WebRTC data channels (DTLS-encrypted) with an optional
additional AES-256-GCM layer when a password is set. What is and isn't protected:

**Protected**
- File contents in transit and in any relayed transport (DTLS), and independently
  under the password layer.
- Against the signaling broker seeing file contents — it never carries any.

**Not protected / known limitations**
- The free public PeerJS broker sees signaling metadata: peer IDs, SDP offers/answers,
  and ICE candidates (including your IP address).
- A peer ID is a capability link: whoever holds the URL can attempt to connect while
  a sender waits. Without a password, no additional authentication is applied.
- Without a TURN relay, hostile-network scenarios degrade to connection failures —
  which is safe but inconvenient.
- The optional password is not strength-checked; a weak password weakens only the
  extra layer, never the underlying DTLS transport.

## Supported versions

Only the latest release receives security fixes.
