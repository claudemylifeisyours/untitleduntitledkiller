# GitHub Support appeal — ready to send

**How to send:** go to https://support.github.com/contact (or reply to the suspension email).
Sign in as the suspended account if it lets you; if not, use the web form and give the
account name. Paste the message below. Keep it polite and short — a real person reads it.

**Subject:** Appeal: account suspension — small music app, moving file hosting off GitHub

**Message:**

Hi GitHub Support,

My account (apollossandbox) was suspended and I'd like to appeal. I use it to store the
source code for a small music app I'm building (Compass Music Player). I'm not sure what rule
I crossed, and I want to fix it.

I think the problem may have been how I was using the repo: the app's installer and its
auto-update file were being downloaded directly from the repository by end users, and the build
was committing an ~85 MB installer binary into git history on every release. I understand that
isn't what repositories are for. I've already moved all of that to my own file hosting
(Cloudflare), and I'm changing the build so it never commits large binaries to GitHub again —
the repo will only hold source code from now on.

Could you let me know the specific reason for the suspension, and what I need to do to have the
account restored? I'm happy to make any changes you require. The code is my own work and the
account is only used for this project.

Thank you for your time.

---

## If the appeal fails or is slow — the new-home checklist (don't send this part)
- The whole `apollossandbox` user is suspended, so a new repo under it won't work. A new home
  means a **different** GitHub account owning a new org named `compass` (add a backup owner).
- The full code is safe in this working copy; I can push it to any account/org you can reach.
- Before relying on any GitHub account, the build must upload installers to Cloudflare instead
  of committing them (that's the thing that likely caused the suspension). Downloads and the
  updater are already moved to Cloudflare in this branch set.
