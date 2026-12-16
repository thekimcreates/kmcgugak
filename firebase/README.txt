Public performance filter photos

In Firebase Console, open Firestore Database → Rules. Insert the match block in
performance-avatars.rules inside the existing match /databases/{database}/documents
block. Preserve the memberProfiles rules. Check for broader wildcard grants
before publishing. No other Firebase changes or data imports are needed.

Members can opt in from the updated app under Profile → Settings → Website photo.
Only the selected photo is copied to performanceAvatars/{memberId}. It is public
by ID, so use only pictures approved for public sharing. Photo access through
the new rule stops if the private picture changes or is removed. Members can
delete the public copy or share their replacement picture from the same screen.
A previously shared file can be viewed again if the identical image is restored
before deleting the public copy. Copies already downloaded cannot be recalled.
The website uses the red ring if a photo is unavailable or access is denied.

Only the css, js and performances folders belong on the public web server.
