# Send page: emails, calls, invoices and quotes

Status: approved in conversation on 24 December 2026.

## Intent

One place to do all contact with a customer: write from a template, book a call with a Meet link, and
create and send invoices and quotes. Today that means going back and forth between Gmail, Google
Calendar and the app, and the customer's page only shows part of it.

## Goals

- A **Send** page in the menu with Email, Call, Invoice and Quote. The same four on every contact and
  organisation page, and in Quick add.
- **Email:** pick a customer and a template, change the text, send. Starter templates in es, ca, en and
  nl (call follow-up, missing documents, welcome, deadline reminder), plus their own.
- **Call:** pick the customer, day, time, length and who takes it. The app puts it in the shared Google
  calendar with a Meet link, then emails the customer in the trade name's design. Moving or cancelling
  updates the calendar and emails the customer. A new lead moves to "Free first call booked".
- **Invoice:** create, check, then one "Issue and send" button.
- **Quote:** create, check, send (works already; it only needs to be easy to find).

## Rules

- Every email is shown before it goes out, as the customer will see it.
- One customer at a time. No bulk mail: the privacy policy allows marketing only with consent.
- The parent (or company) who pays can be copied in on an email or a call.
- The invoice is still checked before it is issued, because an issued invoice can't be changed.

## Not in scope

Customers booking calls themselves, reading replies in the app, changes made in Google flowing back
to the app, attachments chosen by hand, scheduled emails.

## Approaches

How calls reach Google:

1. **One shared calendar, connected once for the company (chosen by the founders).** Everything is in
   one place. Every call has the same Google account as its organiser.
2. Each founder connects their own account. Better if each wants calls in their own calendar, but two
   connections to keep alive and no single overview.

How much of Google the app may touch:

1. **`calendar.app.created` (my call).** The app creates a calendar called "Studex" in the connected
   account and can only see and change that one. Private events stay out of reach.
2. `calendar.events` with a list to choose from. Works with a calendar that exists already, but lets
   the app read and change every event of that account.

How the customer hears about the call:

1. **Our own email with the Meet link and a calendar file (my call).** Same look as the other emails,
   text from the templates, recorded on the customer's page.
2. Google's invitation. Less to build, but in Google's design and language, and a second email.

## How it behaves

**Connecting.** Settings > Google Calendar has "Connect". Google asks for permission, the app creates
the "Studex" calendar and explains how to share it with the other founder. Disconnecting keeps the
calendar and stops the app's access. When Google refuses the stored access, the page asks to connect again.

**Gaps in templates.** Texts keep the braces they have today: `{name}` is filled in by the app. Any
other gap, such as `{documents}`, is for the person writing: nothing is sent while one is left.

**Booking.** Google first, then the email. If there is no Meet link or the email fails, the event is
removed again and nothing is booked, so the customer and the calendar never disagree.

**Moving.** If the email fails, the event goes back to its old time.

**Cancelling.** Email first. If Google doesn't answer afterwards, the hourly run removes the event.

**Overlap.** One founder can't have two calls at the same time.

**In Google** an event holds the customer's name, the time and a link back to the app. The customer is
not added as a guest, so their address isn't shared with Google. The founders who take the call are.

**Issue and send.** If the invoice is issued but the email fails, the app says exactly that, and
"Send" is there to try again.

**Letting the customer in.** Someone who isn't a guest of the event has to ask to join. With a personal
Google account, only the account that created the meeting can let them in (Google's help page on
scheduling a meeting). So the calendar must be connected with a Google account both founders can sign
in to. The settings page says so, and each call's page names the account and opens Meet with it.

**Under 16.** The website's privacy policy asks under-16s to have a parent contact us. For them the app
proposes the parent's address and says why.

**In the app** calls get their own layer in the calendar, a line on the customer's timeline, and a
list on the Send page. The layer is off by default in a new personal calendar feed, because the
founders already see these calls in the shared Google calendar.

## Privacy

- Google becomes a processor: it appears on the public sub-processors page while a calendar is connected,
  and must be added to the website's privacy policy.
- A booked call counts as contact for the 12-month limit on enquiries. Emails sent from the app too.
- A person's download includes their calls. Erasing a person deletes their calls here and in Google; it
  is refused while a call is still to come.
- The Google access token is stored encrypted, and is in neither the full export nor the audit log.
- Assistants still can't send, book or cancel anything.

## Left to the builder

Table and file names, the exact wording, and how the texts are stored.
