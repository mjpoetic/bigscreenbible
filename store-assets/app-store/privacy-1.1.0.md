# App privacy and age rating · iOS 1.1.0 (25)

Internal draft for App Store Connect. No answers have been submitted. Compare the live service and provider agreements with the [privacy notice](../../privacy/index.html), the [app manifest](../../ios/App/App/PrivacyInfo.xcprivacy) and the privacy report from the signed archive. Include features reached through the embedded website. Use [Apple’s app privacy definitions](https://developer.apple.com/app-store/app-privacy-details/) for the final answers.

## Proposed data collection answers

Select **Yes** for collection. The app manifest treats all rows as **linked to the user** for **App Functionality** because a signed-in path exists. It also includes **Analytics** for User ID and Product Interaction to cover publisher usage reporting. The proposed tracking answer is **No**, subject to the provider checks below.

| App Store data type | How Big Screen Bible uses it |
| --- | --- |
| Name | Account name from sign-in when supplied, social profile and display names |
| Email Address | Email, Apple relay or Google address for sign-in and account management |
| User ID | Supabase and provider identifiers, account sync, group membership, signed-in API.Bible usage reports |
| Device ID | Optional push subscription token, which can be linked to a signed-in account |
| Contacts | In-app friends and social connections. The app does not need access to the phone’s address book. |
| Sensitive Info | Prayers and reflections voluntarily synced or posted can reveal religious beliefs |
| Emails or Text Messages | Group discussions, replies and encouragement exchanged between readers |
| Other User Content | Synced notes, markings, journal entries, prayer requests and community content |
| Gameplay Content | Synced scores, challenges and game activity |
| Customer Support | Submitted reports and requests for assistance |
| Product Interaction | Reading progress, streaks, reminder activity and publisher passage usage reports |

“Anonymous” prayer requests hide the author from other readers. The service retains the account association for moderation. A private synced journal also leaves the device. Include both when reviewing the disclosures.

## Check before submitting

- Verify API.Bible FUMS reporting, including the signed-in user identifier. Check Supabase logs, third-party sign-in, audio hosts, content delivery, YouTube thumbnail requests and embedded playback for retention, identifiers, advertising and cross-service tracking. A privacy-enhanced video embed alone cannot establish the tracking answer.
- Confirm whether remote search terms, IP addresses, profile images, diagnostics or other request data are kept beyond serving a request. Revisit Search History, Photos or Videos, location, diagnostics and other applicable categories if retained. Check how each provider uses the data. Update the manifest, public notice and store answers together if findings differ.
- Verify the private Presenter Remote channel carries display state and commands only as needed. Saved queues, standalone sound downloads, review-request dates and release-sheet state are local. The app receives no rating from StoreKit. Test English voice recall with on-device recognition and confirm recordings are never transmitted.
- Test notification opt-out, sign-out, account switching and account deletion. Check what is erased, anonymized or retained, including reports, group posts and linked push subscriptions. Verify the live [privacy policy](https://bigscreenbible.com/privacy/) and support links after deploying the matching site.
- Inspect the [privacy manifest report](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests) including dependencies. The main app declares local and app-group preferences and elapsed time for timers. The widget and share extension declare shared preferences. Compare [required reasons](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype) with actual use in the final archive.

## Age rating and moderation

Use [Apple’s age rating definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) and answer for the full experience available to a signed-in reader.

- Account for **User-Generated Content** and **Messaging and Chat**. Readers can post on the community prayer wall, reply and participate in invited reading groups of up to 100. Review the social features against the current questionnaire.
- Check whether embedded players or links let a user navigate freely beyond the curated video catalog, and whether any advertising appears. Review depictions or references to violence, mature themes and other rated material in Scripture and videos. Let the questionnaire determine the rating.
- Confirm filtering, reporting, blocking, moderator response, contact details and moderator MFA using the [moderation checklist](../../SOCIAL-SAFETY-MODERATION.md). Test using separate accounts. Verify public, group and private prayer visibility as both author and reader.
