# Alex, meeting workflow and public-site refinement

## What changed

### Alex as a guided project concierge
- Repositioned the public assistant as Alex, a consultative project concierge.
- Updated the public chat instructions to cover full-stack custom software, SaaS, AI automation, mobile, e-commerce, business systems, dashboards, analytics, APIs and integrations.
- Added contextual actions for the guided project brief, estimate, client portal, portal help, services and discovery meetings.
- The text assistant can carry the visitor's own conversation points into the project brief. The visitor reviews and edits the draft before submitting it.
- Alex must not invent pricing, availability, client work, promises or completed actions. No passwords, payment details or API keys are requested in chat.

### Instant voice
- Added `/meet` with browser WebRTC audio, live assistant audio, user/assistant transcript display, microphone mute, end-session cleanup, connection states and interruption-friendly server VAD.
- Added `POST /api/realtime/session`. The OpenAI standard API key remains server-side. The server creates the Realtime call and returns the SDP answer.
- Added five allowlisted browser actions: open project brief, client portal, a portal section, services, or scheduled booking. Every action displays a confirmation control before navigation.
- Voice transcripts are displayed in the current page only and are not persisted by this implementation.

### Scheduled discovery meetings
- Added `/book`, connected to the existing Admin Studio availability settings and booking records.
- `/api/slots` returns available slots in the configured studio timezone. `/api/book` reserves a slot and creates a random 192-bit room token.
- D1 stores only the SHA-256 hash of the room token. The client receives a unique `/meet?token=...` link after booking.
- `/api/meeting/verify` checks the booking status and join window. The room opens 15 minutes before the booked time and closes 15 minutes after the configured meeting duration. Cancelled and completed bookings cannot join.
- The existing Admin Studio Bookings and Availability views remain the operational controls.
- Booking is disabled until `OPENAI_API_KEY` is configured, so clients cannot reserve a voice slot before the room provider is ready.
- Email notifications use the existing Resend integration. Without Resend credentials, the booking still persists and the join link is shown on the confirmation page, but email is skipped.

### Public-site direction
- Replaced the homepage's fictional named-project preview with an editorial delivery-system visual.
- Removed sample-project/demo links from the public navigation and homepage.
- Moved fictional concept pages under `src/pages/_internal/demos/`, so they are retained for internal reference but not published as public routes.
- Reworked industry pages to use abstract editorial system visuals instead of fictional client screenshots.
- Added restrained hover, reveal and state transitions with reduced-motion fallbacks.

## Required deployment setup

1. Use Node.js 22.19 or newer.
2. Apply the new migration once to both D1 databases:

   ```bash
   npx wrangler d1 execute verishipped-db --remote --file=migrations/0012_meeting_tokens.sql
   npx wrangler d1 execute verishipped-demo --remote --file=migrations/0012_meeting_tokens.sql
   ```

3. Add the OpenAI key as a Cloudflare Pages secret:

   ```bash
   npx wrangler pages secret put OPENAI_API_KEY --project-name verishipped
   ```

4. Ensure the existing Resend secrets are configured if booking emails are required: `RESEND_API_KEY`, `NOTIFY_FROM`, and `NOTIFY_TO`.
5. Configure the studio timezone, working days, hours, slot duration and blocked dates in Admin Studio → Availability.
6. Install and verify:

   ```bash
   npm ci
   npm test
   npm run build
   ```

7. Test on the deployed HTTPS domain. Browser microphone access requires a secure context.

## Manual acceptance checklist

- [ ] `/meet` starts a live voice session after microphone permission.
- [ ] Alex greets the visitor and responds naturally; visitor speech interrupts assistant output.
- [ ] Mute disables and re-enables the microphone track.
- [ ] End stops microphone tracks and closes the peer connection.
- [ ] Alex offers a brief action only when relevant; action confirmation is visible before navigation.
- [ ] The brief destination contains only visitor-provided summary context and remains editable.
- [ ] Portal navigation routes to the requested section and still requires sign-in.
- [ ] `/book` shows the slots configured in Admin Studio and excludes already-booked/blocked times.
- [ ] Booking creates one D1 booking, one lead and a unique private join link.
- [ ] A valid link cannot join before its opening window, after expiry, or after cancellation/completion.
- [ ] Resend delivers the booking notification and client confirmation when configured.
- [ ] Reduced-motion preference disables the new motion effects.

## Known boundaries

- The scheduled room is voice-only; it does not require or request camera access.
- The booking flow uses the built-in Admin Studio availability settings. Google Calendar synchronization is not included in this change.
- Alex's realtime tools are intentionally limited to navigation and draft preparation. They do not create proposals, approve payments, modify client records, or send contractual commitments.
- The full Astro production build and live Realtime session could not be run in this environment because dependency installation did not complete and no OpenAI secret was available. Automated tests, JavaScript syntax checks, TypeScript checks for the changed client scripts, and the new D1 migration smoke test passed.
