"""A recognized generated destination is not a wildcard for missing fragments."""
from pathlib import Path
from copy import deepcopy
import json, shutil, tempfile
from generated_funding_fragments import funding_records, resolves_generated_fragment, referenced_targets, TARGET, ASSETS

ROOT = Path(__file__).resolve().parents[2]
records = funding_records(ROOT)
targets = referenced_targets(ROOT)
assert targets and all(resolves_generated_fragment(ROOT, ROOT / t['path'], t['id']) for t in targets)
assert not resolves_generated_fragment(ROOT, ROOT / TARGET, 'NOT-A-REAL-FUNDING-RECORD')
assert not resolves_generated_fragment(ROOT, ROOT / 'phoenix/projects.html', targets[0]['id'])

with tempfile.TemporaryDirectory(prefix='hap-fragment-controls-') as tmp:
    root = Path(tmp)
    names = [TARGET, '_data/phoenix_funding.json', *ASSETS]
    for name in names:
        p = root / name;p.parent.mkdir(parents=True, exist_ok=True);shutil.copyfile(ROOT / name, p)
    fixture = {name: (root / name).read_bytes() for name in names}
    def rejected(label, mutate):
        for name, content in fixture.items():(root / name).write_bytes(content)
        mutate(root)
        try:
            funding_records(root)
        except (AssertionError, KeyError, ValueError):
            print('PASS rejected', label)
        else:
            raise AssertionError('Invalid generated-fragment proof accepted: ' + label)
    def change_data(root, change):
        path = root / ASSETS[0];data = json.loads(path.read_text().split('=', 1)[1].rstrip(';\n'));change(data)
        path.write_text('window.PHXFunding = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    rejected('missing mount', lambda r:(r / TARGET).write_text((r / TARGET).read_text().replace('id="phx-explorer"', 'id="wrong-mount"')))
    rejected('missing renderer', lambda r:(r / TARGET).write_text((r / TARGET).read_text().replace('../assets/phoenix-funding.js', '../assets/not-the-renderer.js')))
    rejected('duplicate generated ID', lambda r:change_data(r, lambda d:d['rows'].append(deepcopy(d['rows'][0]))))
    rejected('incorrect generated amount', lambda r:change_data(r, lambda d:d['rows'][0].update(amount='1.00')))
    rejected('invented generated ID', lambda r:change_data(r, lambda d:d['rows'][0].update(id='INVENTED-RECORD')))
    for name, content in fixture.items():(root / name).write_bytes(content)
    p = root / TARGET
    p.write_text(p.read_text().replace('</main>', '<span id="'+targets[0]['id']+'"></span></main>'))
    assert not resolves_generated_fragment(root, p, targets[0]['id']), 'Static IDs cannot use the generated fallback'
    print('PASS static ID stays outside generated fallback; browser proof separately rejects duplicate rendered IDs')
print('PASS source-verified generated targets; genuinely missing and unrelated destinations rejected; invalid renderer/data controls rejected')
