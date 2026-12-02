import json,sys,time,urllib.request
RPC="https://api.mainnet-beta.solana.com"
def rpc(method,params):
    body=json.dumps({"jsonrpc":"2.0","id":1,"method":method,"params":params}).encode()
    for i in range(4):
        try:
            req=urllib.request.Request(RPC,data=body,headers={"content-type":"application/json","user-agent":"Mozilla/5.0"})
            with urllib.request.urlopen(req,timeout=30) as r: return json.loads(r.read())
        except Exception as e:
            time.sleep(2*(i+1)); err=str(e)
    return {"error":err}
MINTS={"JTO":"jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL","JUP":"JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN","RAY":"4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R","MET":"METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL","BONK":"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263","DRIFT":"DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7","PUMP":"pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn","KMNO":"KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS","RENDER":"rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof","MPLX":"METAewgxyPbgwsseH8T16a39CQ5VyVxZi9zXiDPY18m","TNSR":"TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6","HNT":"hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux","MNDE":"MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey"}
mode=sys.argv[1]
t=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
if mode=="mints":
    for k,m in MINTS.items():
        r=rpc("getAccountInfo",[m,{"encoding":"jsonParsed"}])
        try:
            v=r["result"]["value"]; info=v["data"]["parsed"]["info"]
            sup=int(info["supply"])/10**info["decimals"]
            print(t,k,v["owner"][:6],"supply=%.6f"%sup,"mintAuth=",info.get("mintAuthority"),"freezeAuth=",info.get("freezeAuthority"),"slot=",r["result"]["context"]["slot"])
        except Exception as e: print(k,"ERR",str(r)[:200])
        time.sleep(0.4)
elif mode=="bal":
    sym=sys.argv[2]; mint=MINTS[sym]
    for spec in sys.argv[3:]:
        label,owner=spec.split("=")
        r=rpc("getTokenAccountsByOwner",[owner,{"mint":mint},{"encoding":"jsonParsed"}])
        a=rpc("getAccountInfo",[owner,{"encoding":"base64","dataSlice":{"offset":0,"length":0}}])
        own=None
        try: own=a["result"]["value"]["owner"] if a["result"]["value"] else "NO_ACCOUNT"
        except: own=str(a)[:80]
        try:
            accs=r["result"]["value"]; tot=sum(float(x["account"]["data"]["parsed"]["info"]["tokenAmount"]["uiAmountString"]) for x in accs)
            print(t,sym,label,owner,"accountOwnerProgram=",own,"tokenAccounts=",len(accs),"balance=%.4f"%tot,"slot=",r["result"]["context"]["slot"])
        except Exception as e: print(sym,label,owner,"ERR",str(r)[:200])
        time.sleep(0.4)
