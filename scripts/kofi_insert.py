"""Add the Ko-fi "buy me some API credits" corner button to a static HTML page.
Used for Lily's and Coolby's public showcase projects (games and public apps;
never student-facing class tools).

Usage: python3 scripts/kofi_insert.py <page.html> [--game] [--hidden] [--bottom=44px]
  --game     hide the button once play starts (first key press or tap)
  --hidden   start hidden (the page decides when to show it, e.g. web edition only)
  --bottom   distance from the bottom edge, to clear a footer or status bar
Idempotent: re-running replaces the block between the lm-kofi markers."""
import re, sys
path = sys.argv[1]; game = '--game' in sys.argv; hidden = '--hidden' in sys.argv
bottom = next((a.split('=')[1] for a in sys.argv if a.startswith('--bottom=')), '12px')
START, END = '<!-- lm-kofi:start -->', '<!-- lm-kofi:end -->'
cup = ('<svg viewBox="0 0 12 11" width="18" height="17" aria-hidden="true" shape-rendering="crispEdges">'
       '<rect x="3" y="0" width="1" height="2" fill="currentColor" opacity=".6"/><rect x="6" y="1" width="1" height="2" fill="currentColor" opacity=".6"/>'
       '<rect x="1" y="4" width="8" height="1" fill="currentColor"/><rect x="1" y="5" width="1" height="4" fill="currentColor"/>'
       '<rect x="8" y="5" width="1" height="4" fill="currentColor"/><rect x="2" y="9" width="6" height="1" fill="currentColor"/>'
       '<rect x="2" y="5" width="6" height="4" fill="#fff"/><rect x="4" y="6" width="2" height="2" fill="#e0425a"/>'
       '<rect x="9" y="5" width="2" height="1" fill="currentColor"/><rect x="10" y="6" width="1" height="2" fill="currentColor"/>'
       '<rect x="9" y="8" width="2" height="1" fill="currentColor"/></svg>')
block = f'''{START}
<!-- Ko-fi support button by Lily Morningstar (lilmnstr.com). A plain link: no outside script, no tracking. -->
<a id="lm-kofi" href="https://ko-fi.com/V6T42D7B3O" target="_blank" rel="noopener noreferrer" aria-label="Buy me some API credits on Ko-fi"{' hidden' if hidden else ''}>{cup}<span>buy me some API credits</span></a>
<style>
#lm-kofi{{position:fixed;left:12px;bottom:{bottom};z-index:2147483000;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;background:#e8a33d;color:#2a1a04;border:2px solid #15201b;border-radius:9px;box-shadow:2px 2px 0 rgba(10,20,15,.4);font:700 13px/1.3 ui-monospace,Menlo,Consolas,"Courier New",monospace;text-decoration:none;opacity:.92;transition:opacity .2s}}
#lm-kofi:hover,#lm-kofi:focus-visible{{opacity:1;color:#2a1a04}}
#lm-kofi:focus-visible{{outline:2px dotted #15201b;outline-offset:2px}}
#lm-kofi:active{{transform:translate(1px,1px)}}
#lm-kofi[hidden]{{display:none}}
@media (max-width:600px){{#lm-kofi{{padding:4px 6px}}#lm-kofi span{{display:none}}}}
@media print{{#lm-kofi{{display:none}}}}
</style>'''
if game:
    block += '''
<script>
/* Out of the way during play: the button shows on the title screen and hides once the game gets a key press or a tap. */
(function(){var k=document.getElementById("lm-kofi");if(!k)return;function off(e){if(e.target&&e.target.closest&&e.target.closest("#lm-kofi"))return;k.hidden=true;["keydown","pointerdown","touchstart"].forEach(function(t){removeEventListener(t,off,true)})}["keydown","pointerdown","touchstart"].forEach(function(t){addEventListener(t,off,true)})})();
</script>'''
block += '\n' + END
s = open(path, encoding='utf-8').read()
if START in s:
    s = re.sub(re.escape(START) + r'.*?' + re.escape(END), lambda m: block, s, flags=re.S)
elif re.search(r'</body>', s, re.I):
    i = [m.start() for m in re.finditer(r'</body>', s, re.I)][-1]
    s = s[:i] + block + '\n' + s[i:]
else:
    s = s.rstrip('\n') + '\n' + block + '\n'
open(path, 'w', encoding='utf-8').write(s)
print('ok', path, 'game' if game else '', 'hidden' if hidden else '')
