"""Create a metadata-only rights review. Never copy assets or grant publication."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
AUDIT = ROOT / 'docs/art/asset-audit-2026-12-11.manifest.json'
SOURCE = 'dd7a20eecf0f1a7c3f4e100f7b2f18c7df2e2785'
EXCLUDED = {'UI-MISC-025', 'UI-MISC-026', 'UI-MISC-027', 'UI-MISC-028'}


def inventory():
    manifest = json.loads(AUDIT.read_text(encoding='utf-8'))
    if manifest['source']['head_sha'] != SOURCE:
        raise ValueError('La fuente de la auditoría ha cambiado')
    for item in manifest['resources']:
        if item.get('distribution_ready') is not False:
            raise ValueError('Distribución bloqueada sin evidencia acreditada: ' + item['id'])
        if not item.get('publication_blocker'):
            raise ValueError('Falta publication_blocker: ' + item['id'])
    data = subprocess.check_output(['git', 'archive', SOURCE, 'assets', 'brand'], cwd=ROOT)
    result = io.StringIO()
    writer = csv.writer(result, lineterminator='\n')
    writer.writerow(['id', 'nombre', 'fuente', 'procedencia_declarada', 'titular_declarado',
                     'licencia_declarada', 'version_licencia', 'permiso_redistribucion',
                     'atribucion', 'sha256', 'dictamen_tecnico', 'aprobacion', 'generador'])
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        for item in sorted(manifest['resources'], key=lambda row: row['id']):
            key, path = item['id'], item['path']
            member = archive.getmember(path)
            if key in seen or not member.isfile():
                raise ValueError(key)
            seen.add(key)
            digest = hashlib.sha256(archive.extractfile(member).read()).hexdigest()
            if digest != item['sha256'] or member.size != item['size_bytes']:
                raise ValueError('Integridad: ' + key)
            state = item['recommended_state']
            status = 'EXCLUIDO' if key in EXCLUDED or state != 'APPROVED' else 'PENDIENTE_DERECHOS'
            source = f'https://github.com/Lean031110/NEMESIS_Cuba/blob/{SOURCE}/{quote(path)}'
            owner = 'Proyecto (declarado, sin acreditación individual)' if item['license_class'] == 'original_project_proprietary' else 'Sin acreditar'
            row = [key, item['name'], source, item['provenance'], owner, item['license'],
                   'Sin acreditar', 'No acreditado', 'Por verificar', digest, state, status, 'CodeRabbit']
            if any(str(value).lstrip().startswith(('=', '+', '-', '@')) for value in row):
                raise ValueError('Campo no apto para hoja de cálculo: ' + key)
            writer.writerow(row)
    if len(seen) != 844 or not EXCLUDED <= seen:
        raise ValueError('Inventario incompleto')
    return result.getvalue().encode('utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    target = AUDIT.with_name('provenance-review.csv')
    content = inventory()
    if args.check:
        if target.read_bytes() != content:
            raise SystemExit('El manifiesto no corresponde a la evidencia original')
    else:
        target.write_bytes(content)
