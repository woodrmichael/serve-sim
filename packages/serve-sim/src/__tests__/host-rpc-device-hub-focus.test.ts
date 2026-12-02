import { expect, test } from "bun:test";
import { createHostRpcHandler } from "../host-rpc";

const FIRST = "11111111-2222-3333-4444-555555555555";
const SECOND = "22222222-2222-3333-4444-555555555555";
const THIRD = "33333333-2222-3333-4444-555555555555";
const request = (udid: string) => ({ method: "focusDeviceHub", params: { udid } });

test("Device Hub focus requires opt-in and a booted simulator ID", async () => {
  const calls: string[] = [];
  const isKnownDevice = async (udid: string) => udid === FIRST;
  const disabled = createHostRpcHandler({ serveSimBin: "", isKnownDevice });
  const enabled = createHostRpcHandler({
    serveSimBin: "",
    isKnownDevice,
    focusDeviceHub: async (udid) => { calls.push(udid); },
  });

  await expect(disabled(request(FIRST))).rejects.toThrow("Device Hub keyboard focus is disabled");
  await expect(enabled(request("--args"))).rejects.toThrow("invalid udid");
  await expect(enabled(request(SECOND))).rejects.toThrow("unknown or not booted device");
  expect(calls).toEqual([]);
  await expect(enabled(request(FIRST))).resolves.toEqual({ ok: true });
  expect(calls).toEqual([FIRST]);
});

test("a slow Device Hub handoff gives way to the last selection", async () => {
  const calls: string[] = [];
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const rpc = createHostRpcHandler({
    serveSimBin: "",
    isKnownDevice: async () => true,
    focusDeviceHub: async (udid) => {
      calls.push(udid);
      if (udid === FIRST) {
        started.resolve();
        await release.promise;
      }
    },
  });

  const first = rpc(request(FIRST));
  await started.promise;
  const second = rpc(request(SECOND));
  const third = rpc(request(THIRD));
  release.resolve();
  expect(await Promise.all([first, second, third])).toEqual([{ ok: false }, { ok: false }, { ok: true }]);
  expect(calls).toEqual([FIRST, THIRD]);
});

test("an older selection cannot take focus after a slower device lookup", async () => {
  const calls: string[] = [];
  const known = Promise.withResolvers<boolean>();
  const rpc = createHostRpcHandler({
    serveSimBin: "",
    isKnownDevice: (udid) => udid === FIRST ? known.promise : Promise.resolve(true),
    focusDeviceHub: async (udid) => { calls.push(udid); },
  });

  const first = rpc(request(FIRST));
  await expect(rpc(request(SECOND))).resolves.toEqual({ ok: true });
  known.resolve(true);
  await expect(first).resolves.toEqual({ ok: false });
  expect(calls).toEqual([SECOND]);
});
