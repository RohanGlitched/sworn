import json,sys,time,urllib.request,urllib.error,os,re
ENV="I:/Programs/ListofHackathon/hackathons/60-long-tail/.env.local"
key=None
for line in open(ENV,encoding='utf-8'):
    m=re.match(r'\s*COINGECKO_API_KEY\s*=\s*(.*)\s*$',line)
    if m: key=m.group(1).strip().strip('"').strip("'")
OUT=sys.argv[1]
def cg(path,name):
    url="https://pro-api.coingecko.com/api/v3"+path
    req=urllib.request.Request(url,headers={"x-cg-pro-api-key":key,"accept":"application/json","user-agent":"Mozilla/5.0"})
    t=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
    try:
        with urllib.request.urlopen(req,timeout=30) as r:
            body=r.read().decode(); code=r.status
    except urllib.error.HTTPError as e:
        body=e.read().decode()[:500]; code=e.code
    open(f"{OUT}/{name}.json","w",encoding='utf-8').write(body)
    print(t,code,path,len(body))
    time.sleep(0.3)
for spec in sys.argv[2:]:
    path,name=spec.split('|')
    cg(path,name)
