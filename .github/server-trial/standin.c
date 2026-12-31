/* A stand-in for one of the game's two Linux programs (frontier-herald, frontier-keeper): a real x86_64 program, so that the unit's own line runs unchanged.
   It hands everything over to standin.py. The words in `knows` are the ones that vps-release.mjs looks for in a keeper. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
static const char knows[] = "stand-in (health_file; each write now keeps back what it needs itself)";
int main(int argc, char **argv) {
  const char *name = strrchr(argv[0], '/'), *to = getenv("WYLLS_REHEARSAL_STANDIN");
  char *list[argc + 4];
  int n = 0;
  name = name ? name + 1 : argv[0];
  if (strncmp(name, "frontier-", 9) == 0) name += 9;
  list[n++] = "/usr/bin/python3";
  list[n++] = (char *)(to ? to : "/opt/wylls-trial/standin.py");
  list[n++] = (char *)name;
  for (int i = 1; i < argc; i++) list[n++] = argv[i];
  list[n] = NULL;
  execv(list[0], list);
  perror(knows);
  return 1;
}
