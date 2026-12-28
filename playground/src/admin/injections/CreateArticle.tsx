import { LinkButton } from "@strapi/design-system";
import { Link } from "react-router-dom";

const CreateArticle = () => (
  <LinkButton
    tag={Link}
    to="/content-manager/collection-types/api::article.article/create"
  >
    Write an article
  </LinkButton>
);

export default CreateArticle;
