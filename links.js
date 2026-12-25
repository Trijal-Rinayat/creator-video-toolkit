// The two outward-facing actions deliberately ignore file names, captions,
// issue text, the current page URL and account details. No network request
// is made by this module. A user must explicitly open a GitHub draft.
const PublicLinks = (() => {
  const demo = 'https://trijal-rinayat.github.io/creator-video-toolkit/?demo=1';
  const tools = new Map([['check','Video check'],['subtitles','Subtitles'],['compress','Compress'],['batch','Batch check']]);
  function issue(kind, mode) {
    const area = tools.get(mode) || 'Toolkit';
    const bug = kind === 'bug';
    const title = (bug ? '[Bug] ' : '[Idea] ') + area + ' — ';
    const prompt = bug
      ? '### Steps to reproduce\n1. \n2. \n\n### Expected result\n\n### Actual result\n\n### Browser and device type\n'
      : '### What are you trying to do?\n\n### What would help?\n\n### How would you know it works?\n';
    const body = '<!-- Public issue. Please omit private footage, captions, email and contact details. -->\n' +
      'Creator Video Toolkit v1.2.0 · ' + area + '\n\n' + prompt;
    return 'https://github.com/Trijal-Rinayat/creator-video-toolkit/issues/new?' + new URLSearchParams({title,body}).toString();
  }
  return Object.freeze({demo,issue});
})();
