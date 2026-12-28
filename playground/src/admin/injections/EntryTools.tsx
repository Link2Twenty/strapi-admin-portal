import { useEffect, useState } from "react";
import { Button, Flex, Typography } from "@strapi/design-system";
import { useFetchClient } from "@strapi/strapi/admin";
import { useNavigate } from "react-router-dom";

type Entries = { results: { documentId: string }[] };

type EntryToolsProps = { uid: string; id: string };

/** Shows its props and some state, and navigates straight to another entry or away */
const EntryTools = ({ uid, id }: EntryToolsProps) => {
  const [count, setCount] = useState(0);
  const [otherId, setOtherId] = useState<string>();
  const { get } = useFetchClient();
  const navigate = useNavigate();

  useEffect(() => {
    get<Entries>(`/content-manager/collection-types/${uid}?sort=id:ASC`)
      .then(({ data }) => {
        const ids = data.results.map(({ documentId }) => documentId);
        setOtherId(ids.find((other) => other !== id));
      })
      .catch(() => {});
  }, [get, uid, id]);

  return (
    <Flex
      direction="column"
      alignItems="stretch"
      gap={2}
      paddingTop={2}
      width="100%"
    >
      <Typography data-testid="entry-id">{id}</Typography>
      <Button variant="tertiary" onClick={() => setCount(count + 1)}>
        {`Count: ${count}`}
      </Button>
      <Button
        variant="tertiary"
        disabled={!otherId}
        onClick={() =>
          navigate(`/content-manager/collection-types/${uid}/${otherId}`)
        }
      >
        Other entry
      </Button>
      <Button variant="tertiary" onClick={() => navigate("/me")}>
        Leave for profile
      </Button>
    </Flex>
  );
};

export default EntryTools;
