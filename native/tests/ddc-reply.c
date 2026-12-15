#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "ddc_reply.h"
static void checksum(uint8_t *data) { data[10]=0x50; for(int i=0;i<10;++i)data[10]^=data[i]; }
int main(void) {
 uint8_t reply[11]={0x6e,0x88,0x02,0,0x60,0,0x01,0x02,0,3,0};int cur=-1,max=-1;checksum(reply);
 assert(sb_parse_ddc_reply(reply,sizeof reply,0x60,&cur,&max));assert(cur==3&&max==258);
 reply[9]=0;checksum(reply);assert(sb_parse_ddc_reply(reply,sizeof reply,0x60,&cur,&max)&&cur==0);
 assert(!sb_parse_ddc_reply(reply,10,0x60,&cur,&max));
 assert(!sb_parse_ddc_reply(reply,11,0x10,&cur,&max));
 reply[3]=1;checksum(reply);assert(!sb_parse_ddc_reply(reply,11,0x60,&cur,&max));
 reply[3]=0;checksum(reply);reply[9]=1;assert(!sb_parse_ddc_reply(reply,11,0x60,&cur,&max));
 memset(reply,0,sizeof reply);assert(!sb_parse_ddc_reply(reply,11,0x60,&cur,&max));
 /* Capabilities reply (0xE3) tests: valid fragment, EOF, wrong offset, bad checksum */
 {
  const char *text = "(vcp(60(0F 11)))";
  size_t tlen = strlen(text);
  uint8_t cap[40] = {0};
  cap[0] = 0x6e;
  cap[1] = (uint8_t)(0x80 | (tlen + 3));
  cap[2] = 0xe3;
  cap[3] = 0x00;
  cap[4] = 0x20; /* offset 32 */
  memcpy(cap + 5, text, tlen);
  uint8_t chk = 0x50;
  for (size_t i = 0; i < 5 + tlen; ++i) chk ^= cap[i];
  cap[5 + tlen] = chk;
  const uint8_t *frag = NULL;
  size_t flen = 99;
  assert(sb_parse_capabilities_reply(cap, sizeof cap, 0x0020, &frag, &flen));
  assert(flen == tlen && memcmp(frag, text, tlen) == 0);
  assert(!sb_parse_capabilities_reply(cap, sizeof cap, 0x0000, &frag, &flen)); /* wrong offset */
  cap[5 + tlen] ^= 0xff;
  assert(!sb_parse_capabilities_reply(cap, sizeof cap, 0x0020, &frag, &flen)); /* bad checksum */
  /* Empty EOF fragment (payload_len = 3 -> frag_len = 0) */
  uint8_t eof[6] = {0x6e, 0x83, 0xe3, 0x00, 0x30, 0};
  eof[5] = 0x50 ^ eof[0] ^ eof[1] ^ eof[2] ^ eof[3] ^ eof[4];
  assert(sb_parse_capabilities_reply(eof, sizeof eof, 0x0030, &frag, &flen));
  assert(flen == 0);
 }
 puts("DDC reply: valid, zero, endian, truncation, wrong feature, error, corruption, empty and capabilities checks passed");
}
