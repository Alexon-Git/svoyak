"""One-time owner import. Only use with the generated Katya.siq."""
import base64, json, mimetypes, subprocess, sys, tempfile, uuid, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

def store(key, value):
    data = base64.b64encode(json.dumps(value, ensure_ascii=False).encode()).decode()
    key = 'preset:katya' if key == 'preset:katya' else str(uuid.UUID(key))
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp)/'seed.sql'
        f.write_text(f"""insert into public.svoyak_data(k,v,expires)
        values ('{key}',convert_from(decode('{data}','base64'),'UTF8')::jsonb,'infinity')
        on conflict(k) do update set v=excluded.v, expires=excluded.expires;""")
        subprocess.run(['npx','supabase','db','query','--remote=oqfppdeqebfcgeqfeatu','--yes','--file',str(f)],check=True,stdout=subprocess.DEVNULL)

with zipfile.ZipFile(sys.argv[1]) as z:
    doc=ET.fromstring(z.read('content.xml'))
    for el in doc.iter():
        el.tag=el.tag.split('}')[-1]
    rounds=[]
    images={}
    for r in doc.iter('round'):
        cells=[]
        rounds.append(dict(name=r.get('name'),final=r.get('type')=='final',cells=cells))
        for t in r.iter('theme'):
            for q in t.iter('question'):
                cell=dict(theme=t.get('name'),price=int(q.get('price')),text='',solution=' / '.join(a.text or '' for a in q.findall('right/answer')))
                for p in q.iter('param'):
                    prompt=p.get('name')=='question'
                    for i in p.iter('item'):
                        if i.get('type')=='image':
                            uid=str(uuid.UUID(Path(i.text).stem))
                            mime=mimetypes.guess_type(i.text)[0]
                            if mime not in ('image/jpeg','image/webp','image/png'): raise ValueError(i.text)
                            images[uid]=dict(src='data:'+mime+';base64,'+base64.b64encode(z.read('Images/'+i.text)).decode())
                            cell['image' if prompt else 'picture']=uid
                        else:
                            cell['text' if prompt else 'solution']=i.text or ''
                cells.append(cell)
if [len(r['cells']) for r in rounds]!=[15,15,1] or len(images)!=40: raise ValueError('Нужен Katya.siq')
print('31 вопрос, 40 изображений')
if '--apply' in sys.argv:
    for n,(uid,v) in enumerate(images.items(),1):
        print(f'{n}/40',flush=True)
        store(uid,v)
    store('preset:katya',{'rounds':rounds})
    print('Готово')
