# Android 1.1.0 · Play Console worksheet

Working draft for the package owner. No store answers have been submitted. Review the website loaded in the app, the native shell, SDKs and service configuration together. Start with [Google’s Data safety definitions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) and the [Big Screen Bible privacy notice](../../privacy/index.html).

## Collection and use

Proposed collection answer **Yes**. Guest reading works without an account. Check the optional and required choices per feature and data type, including SDK activity before a reader signs in.

| Play category to review | Data and purpose |
| --- | --- |
| Personal info | Account name, email, identifiers, optional social profile, friend connections, account management and sign-in. Include religious beliefs revealed by synced reflections and prayer requests. |
| Messages | Group discussions, community replies and encouragement sent to other readers. Include message content and account relationships where retained. |
| App activity | Synced reading history, streaks, game progress, challenge activity, notes, markings, plans, prayers and journal entries. Assess app interactions, other user-generated content and other actions individually. |
| App activity · in-app search | Search terms and passage requests for online providers. Verify service and log retention, including any ephemeral processing. |
| Device or other IDs | Firebase installation identifiers and messaging tokens, notifications and installation management. Check SDK defaults before classifying the data as optional. |
| Support and moderation | Report details, submitted content and account IDs used to respond, enforce restrictions and prevent abuse. |
| Diagnostics and additional data | Review SDK and host logs, profile image URLs, embedded video requests, network metadata and error reporting. Confirm what is collected, retained or transferred. |

The Android microphone feature uses on-device English recognition when supported. Verify that recognition audio stays local. Consider any separately synced user text on its own merits. Local fonts, widget layout and offline Bible files do not establish transmission.

## Sharing, retention and deletion checks

- Verify which transfers qualify as service-provider or user-initiated exceptions under Google’s definitions. Review Supabase, Google sign-in, [Firebase Cloud Messaging and Firebase installations](https://firebase.google.com/docs/android/play-data-disclosure), video thumbnails and playback, remote Bible APIs, audio hosts and CDN logs. Confirm advertising and analytics practices, including API.Bible usage reports with a signed-in identifier. Leave the sharing answer open until those facts are verified.
- Check encryption in transit, retention schedules and deletion exceptions. Test notification opt-out, logout, account switching and deletion with a disposable account. Verify the public [account deletion directions](https://bigscreenbible.com/privacy/#choices) and an outside-app request path before entering the deletion URL.
- An anonymous community byline still has an account association for moderation. Private synchronized journals leave the device. Presenter Remote sends display state and playback commands within a private same-account channel. Confirm actual retention and avoid treating account visibility as a proxy for collection.

## Content rating, audience and community

Review the [content rating questionnaire](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en) for user interaction, shared content and communication, including invited reading groups of up to 100, prayer walls, replies, friends and game challenges. Assess Scripture themes and embedded video content, advertising and outbound navigation. Confirm intended age groups separately and use the questionnaire’s resulting rating.

Before rollout, verify [Google’s user-generated content safeguards](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) with two test accounts. Check consent before posting, filtering, reporting, blocking, moderation response and the difference between private, group and community visibility. Confirm the [moderation procedures](../../SOCIAL-SAFETY-MODERATION.md) and moderator access.
