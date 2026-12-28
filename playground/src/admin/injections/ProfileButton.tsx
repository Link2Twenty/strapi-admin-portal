import { Button } from "@strapi/design-system";
import { useNavigate } from "react-router-dom";

const ProfileButton = () => {
  const navigate = useNavigate();

  return (
    <Button variant="tertiary" onClick={() => navigate("/")}>
      Back to home
    </Button>
  );
};

export default ProfileButton;
