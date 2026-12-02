import json,sys,time
sys.path.insert(0,sys.argv[1])
from rpc_lib import rpc
owner,mint=sys.argv[2],sys.argv[3]
r=rpc("getTokenAccountsByOwner",[owner,{"mint":mint},{"encoding":"jsonParsed"}])
for x in r["result"]["value"]:
    ta=x["pubkey"]; print("token account",ta,x["account"]["data"]["parsed"]["info"]["tokenAmount"]["uiAmountString"])
    s=rpc("getSignaturesForAddress",[ta,{"limit":int(sys.argv[4]) if len(sys.argv)>4 else 10}])
    sigs=s.get("result",[])
    print("n sigs",len(sigs))
    for g in sigs[:6]:
        print(time.strftime('%Y-%m-%d %H:%M',time.gmtime(g["blockTime"])) if g.get("blockTime") else None, g["signature"][:20], g.get("err"))
    if sigs:
        last=sigs[-1]; print("oldest in page", time.strftime('%Y-%m-%d',time.gmtime(last["blockTime"])))
        tx=rpc("getTransaction",[sigs[0]["signature"],{"encoding":"jsonParsed","maxSupportedTransactionVersion":0}])
        m=tx["result"]["meta"]
        for a,b in zip(m.get("preTokenBalances",[]),m.get("postTokenBalances",[])):
            pass
        pre={p["accountIndex"]:(p["owner"],p["uiTokenAmount"]["uiAmountString"]) for p in m.get("preTokenBalances",[]) if p["mint"]==mint}
        post={p["accountIndex"]:(p["owner"],p["uiTokenAmount"]["uiAmountString"]) for p in m.get("postTokenBalances",[]) if p["mint"]==mint}
        for k in set(pre)|set(post): print(" latest tx balance change", k, pre.get(k), "->", post.get(k))
